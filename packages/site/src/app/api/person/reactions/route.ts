// The signed-in person's own reactions, read from the relay AS the person (proposal 0010 left the button on "Curtir" after a reload,
// because the site read the relay without her credential). The browser signs one read credential per relay path with the device key
// (src/lib/person/client.ts, `myReactions`); this route only checks that every credential is the signed-in person's own and that every
// path is an allowed reaction read, carries them to the relay untouched and returns own reactions only. For forum replies, verify a cached
// object id against the relay because the reply list carries only aggregate counts.
import type { NextRequest } from 'next/server'
import { NOT_READY, SIGNED_OUT, answer, isFailure, jsonBody, refuse } from '@/lib/folgali/api'
import { IssuerFailure, issuersReady, knownUid, personFromRovemark, readOnRelayAs } from '@/lib/folgali/issuers'
import { accessFromRequest } from '@/lib/folgali/session'
import { receiptFor } from '@/lib/folgali/reaction-receipts'
import { OBJECT_ID, OBJECT_PATH, TOPIC_PATH, UPDATE_PATH, MAX_READS, POST_PATH, READ_CREDENTIAL, REPLIES_PATH, reactionsFrom } from '@/lib/person/reads'

export const dynamic = 'force-dynamic'

const FORM = { status: 400, code: 'corpo', message: 'O pedido não tem a forma esperada.' }
type Read = { path: string; credential: string; target?: string }

function readsOf(body: Record<string, unknown>): Read[] | null {
  if (Object.keys(body).some((k) => k !== 'reads') || !Array.isArray(body.reads)) return null
  const reads = body.reads as unknown[]
  if (reads.length < 1 || reads.length > MAX_READS) return null
  const out: Read[] = []
  for (const r of reads) {
    if (typeof r !== 'object' || r === null) return null
    const { path, credential, target, ...rest } = r as Record<string, unknown>
    if (Object.keys(rest).length || typeof path !== 'string' || typeof credential !== 'string') return null
    if (![POST_PATH, REPLIES_PATH, TOPIC_PATH, UPDATE_PATH, OBJECT_PATH].some(re => re.test(path))) return null
    if (!READ_CREDENTIAL.test(credential)) return null
    if (target !== undefined && (typeof target !== 'string' || !OBJECT_ID.test(target) || !OBJECT_PATH.test(path))) return null
    out.push({ path, credential, target })
  }
  return out
}

export async function POST(req: NextRequest) {
  const ready = issuersReady()
  if (!ready) return refuse(NOT_READY)
  const body = await jsonBody(req, 24_000)
  if (isFailure(body)) return refuse(body)
  const who = await accessFromRequest(req)
  if (!who) return refuse(SIGNED_OUT)
  const reads = readsOf(body)
  if (!reads) return refuse(FORM)
  try {
    const uid = knownUid(who.pessoa) ?? (await personFromRovemark(ready.login, who.pessoa, who.at)).uid
    if (reads.some((r) => READ_CREDENTIAL.exec(r.credential)![1] !== uid)) {
      return refuse({ status: 403, code: 'outro_leitor', message: 'Só dá para ler como você mesmo.' })
    }
    const reactions: Record<string, string | null> = {}
    // a refused read (another device published last, the post is gone) just leaves its ids out: the button stays as the page drew it
    const receipts: Record<string, string> = {}
    // A forum reply has no minhaReacao. Only the device can sign the read of its reaction
    // inside a closed community. Return the accepted ID as a hint for that second signed read.
    const hints: Record<string, string> = {}
    await Promise.all(reads.map(async ({ path, credential, target }) => {
      const id = OBJECT_PATH.exec(path)?.[1]
      if (id && (target ? receiptFor(uid, target) !== id : !receiptFor(uid, id))) return
      const a = await readOnRelayAs(ready.relay, path, credential).catch(() => null)
      if (a?.status !== 200) return
      if (!id) {
        Object.assign(reactions, reactionsFrom(a.json))
        return
      }
      const o = a.json.objeto as { id?: string; tipo?: string; autor?: string; corpo?: { alvo?: string; reacao?: string } } | undefined
      if (o?.id !== id) return
      if (!target) {
        if (o.tipo === 'resposta-forum' || o.tipo === 'pagina-publicar') reactions[id] ??= null
        return
      }
      if (o.tipo !== 'reacao' || o.autor !== uid || o.corpo?.alvo !== target) return
      const kind = o.corpo.reacao
      if (kind === 'curtir' || kind === 'util') {
        reactions[target] = kind
        receipts[target] = id
      }
    }))
    for (const target of Object.keys(reactions)) {
      const id = receiptFor(uid, target)
      if (id && !receipts[target]) hints[target] = id
    }
    return answer({ reactions, ...(Object.keys(hints).length ? { hints } : {}), ...(Object.keys(receipts).length ? { receipts } : {}) })
  } catch (e) {
    if (e instanceof IssuerFailure) return refuse(e.failure)
    return refuse({ status: 502, code: 'rovemark', message: 'A Rovemark não respondeu. Tente de novo.' })
  }
}
