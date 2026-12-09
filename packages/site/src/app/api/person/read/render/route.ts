// Receives exact GETs signed by the device for a server render. Only the relay decides visibility.
import type { NextRequest } from 'next/server'
import { NOT_READY, SIGNED_OUT, answer, isFailure, jsonBody, refuse } from '@/lib/folgali/api'
import { IssuerFailure, issuersReady, knownUid, personFromRovemark, readOnRelay } from '@/lib/folgali/issuers'
import { accessForRender } from '@/lib/folgali/session'
import { rememberRenderReads } from '@/lib/folgali/vault'
import { DENIED_READ_MAX_AGE_S, OWN_COMMUNITIES, SIGNED_READS_MAX_AGE_S, credentialHeader, parseSignedReads, type RenderRead } from '@/lib/person/signable'

export const dynamic = 'force-dynamic'

export async function POST(req: NextRequest) {
  const ready = issuersReady()
  if (!ready) return refuse(NOT_READY)
  const body = await jsonBody(req, 8_000)
  if (isFailure(body)) return refuse(body)
  const session = await accessForRender(req)
  if (!session) return refuse(SIGNED_OUT)
  const now = Math.floor(Date.now() / 1000)
  const batch = parseSignedReads(body, now)
  if (!batch) return refuse({ status: 400, code: 'corpo', message: 'A leitura não tem a forma esperada.' })
  const { sid, secret, who } = session
  try {
    const uid = knownUid(who.pessoa) ?? (await personFromRovemark(ready.login, who.pessoa, who.at)).uid
    if (batch.u !== uid || batch.r.some(([path]) => {
      const owner = OWN_COMMUNITIES.exec(path)?.[1]
      return owner !== undefined && owner !== uid
    })) return refuse({ status: 403, code: 'outro_leitor', message: 'Só dá para ler como você mesmo.' })

    const reads: RenderRead[] = []
    let limited = false
    for (const [path, at, signature] of batch.r) {
      const auth = credentialHeader(uid, at, signature)
      const r = await readOnRelay(ready.relay, path, auth)
      if (r.status === 200) reads.push({ path, until: Math.min(at, now) + SIGNED_READS_MAX_AGE_S, auth })
      else if (r.status === 404 || r.status === 403) reads.push({ path, until: now + DENIED_READ_MAX_AGE_S })
      else if (r.status === 429) { limited = true; break }
    }
    if (!reads.length && limited) return refuse({ status: 429, code: 'limite_de_taxa', message: 'Espere um pouco e tente de novo.' })
    const finished = Math.floor(Date.now() / 1000)
    if (reads.length && !rememberRenderReads(sid, who.pessoa, secret, reads, finished)) return refuse(SIGNED_OUT)
    return answer({ refresh: reads.some((r) => r.auth && r.until > finished) })
  } catch (e) {
    if (e instanceof IssuerFailure) return refuse(e.failure)
    return refuse({ status: 502, code: 'rele', message: 'A folgali não respondeu. Tente de novo.' })
  }
}
