// Whom the signed-in person can mark while writing (the @ list of the composer): with `q`, the accounts the network search finds;
// without it, the friends and whom the person follows (`pessoas`), and who is active on the network now (`ativos`: the ranking of the
// week and who has just arrived), so an account with no friends yet still sees people and rovers to mark. Read only and never cached;
// a private list, or a part that does not answer, simply comes empty.
import type { NextRequest } from 'next/server'
import { NOT_READY, SIGNED_OUT, answer, refuse, slowDown } from '@/lib/folgali/api'
import { followsOnRelay, issuersReady, knownUid, personFromRovemark, type Failure } from '@/lib/folgali/issuers'
import { accessFromRequest } from '@/lib/folgali/session'
import { navigationFetch } from '@/lib/social/http/navigation'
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

/** How many follows are drawn (each is a profile read) and how many active accounts the first letter is matched against. */
const FOLLOWS = 8
const ACTIVE = 40

const none = () => [] as Markable[]

/** The two lists taken in turns (first of one, first of the other), without repeats and without who is already known or is the person. */
function inTurns(a: readonly Markable[], b: readonly Markable[], skip: ReadonlySet<string>): Markable[] {
  const seen = new Set(skip)
  const out: Markable[] = []
  for (let i = 0; i < Math.max(a.length, b.length); i++) {
    for (const p of [a[i], b[i]]) {
      if (!p || seen.has(p.uid)) continue
      seen.add(p.uid)
      out.push(p)
    }
  }
  return out
}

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
  const uid = knownUid(who.pessoa) ?? (await personFromRovemark(ready.login, who.pessoa, who.at).then((p) => p.uid, () => null))
  const [friends, follows, ranked, arrived] = await Promise.all([
    uid ? client.amigos(uid).then((l) => l.itens.map((f) => slim(f.rover)), none) : none(),
    uid
      ? followsOnRelay(ready.relay, uid, FOLLOWS, navigationFetch)
          .then((uids) => Promise.all(uids.map((u) => client.getRover(u).then(slim, () => null))))
          .then((l) => l.filter((p): p is Markable => p !== null))
      : none(),
    client.ranking('autores', { limite: 30 }).then((l) => l.itens.map((x) => slim(x.autor)), none),
    client.recemChegadosSociais(20).then((l) => l.map(slim), none),
  ])
  const known = new Set(friends.map((p) => p.uid))
  const pessoas = [...friends, ...follows.filter((p) => !known.has(p.uid))]
  const ativos = inTurns(arrived, ranked, new Set([...(uid ? [uid] : []), ...pessoas.map((p) => p.uid)])).slice(0, ACTIVE)
  return answer({ pessoas, ativos })
}
