// Carries to the relay an envelope the BROWSER signed with the device key ({ objeto, atestado? }). Nothing is changed or signed
// here: the server only checks that the object is the signed-in person's own (author = her uid) and passes the relay's answer
// back as is (422 vazamento, 409 previo_incorreto, 409 atestado_antigo...). Same origin, so the relay needs no CORS.
// @rover (docs/ROVER-HANDLE.md): when what she published marks @rover, the request goes to the PRIVATE queue here, for the rover she
// chose in `pedidoAoRover` (checked against her own list) or her default one. That choice never reaches the relay, and the answer
// says what happened (`pedidoAoRover`) only to her.
import type { NextRequest } from 'next/server'
import { MINOR, NOT_READY, NO_CONSENT, SIGNED_OUT, answer, isFailure, jsonBody, refuse, slowDown } from '@/lib/folgali/api'
import { consentOf } from '@/lib/folgali/vault'
import { IssuerFailure, issuersReady, knownUid, personFromRovemark, publishOnRelay } from '@/lib/folgali/issuers'
import { accessFromRequest } from '@/lib/folgali/session'
import { writeBudget } from '@/lib/folgali/write-budget'
import type { HttpClient } from '@/lib/http-client'
import { getNetwork } from '@/lib/get-network'
import { enqueue } from '@/lib/folgali/rover-queue'
import { mentionsRover } from '@/lib/rover-mention'
import { inviteIfAllowed, later } from '@/lib/folgali/rover-invite'

export const dynamic = 'force-dynamic'

const FORM: { status: number; code: string; message: string } = { status: 400, code: 'corpo', message: 'O pedido não tem a forma esperada.' }
export async function POST(req: NextRequest) {
  const ready = issuersReady()
  if (!ready) return refuse(NOT_READY)
  const body = await jsonBody(req, 48_000)
  if (isFailure(body)) return refuse(body)
  const who = await accessFromRequest(req)
  if (!who) return refuse(SIGNED_OUT)
  if (!consentOf(who.pessoa)) return refuse(NO_CONSENT)
  if (Object.keys(body).some((k) => k !== 'objeto' && k !== 'atestado' && k !== 'pedidoAoRover')) return refuse(FORM)
  const object = body.objeto as Record<string, unknown> | undefined
  const attestation = body.atestado as Record<string, unknown> | undefined
  if (!object || typeof object !== 'object' || typeof object.autor !== 'string') return refuse(FORM)
  const ask = askOf(body.pedidoAoRover)
  if (ask === false) return refuse(FORM)
  const wait = writeBudget.take(who.pessoa, Date.now())
  if (wait) return refuse(slowDown(wait))
  try {
    // a photo (`imagem`): only from an account Rovemark says is 18 or over, asked fresh every time
    if (object.tipo === 'imagem' && (await personFromRovemark(ready.login, who.pessoa, who.at)).adult !== true) return refuse(MINOR)
    const uid = knownUid(who.pessoa) ?? (await personFromRovemark(ready.login, who.pessoa, who.at)).uid
    if (object.autor !== uid || (attestation !== undefined && (typeof attestation !== 'object' || attestation === null || attestation.uid !== uid))) {
      return refuse({ status: 403, code: 'outro_autor', message: 'Só dá para publicar como você mesmo.' })
    }
    // only the signed envelope goes to the relay: the rover choice stays here
    const r = await publishOnRelay(ready.relay, attestation ? { objeto: object, atestado: attestation } : { objeto: object })
    writeBudget.answered(who.pessoa, r.status, Date.now())
    // what she just published shows on her next page (profile, wall, buttons), not the copy read a few seconds ago
    if (r.status < 300) {
      // duck typed: route handlers and pages are separate bundles, so `instanceof` would not see the shared client as a ClienteHttp
      const client = getNetwork().cliente as Partial<Pick<HttpClient, 'esquecerCache'>>
      client.esquecerCache?.()
      const queued = roverRequestOf(who.pessoa, object, r.json, ask)
      if (queued) return answer({ ...r.json, pedidoAoRover: queued }, r.status)
    }
    return answer(r.json, r.status)
  } catch (e) {
    if (e instanceof IssuerFailure) return refuse(e.failure)
    return refuse({ status: 502, code: 'rele', message: 'A folgali não respondeu. Tente de novo.' })
  }
}

/** The optional `pedidoAoRover: { rover?, idioma? }` of the body: undefined when absent, false when it has another shape. */
function askOf(x: unknown): { rover?: string; idioma?: string } | undefined | false {
  if (x === undefined) return undefined
  if (typeof x !== 'object' || x === null || Array.isArray(x)) return false
  const o = x as Record<string, unknown>
  if (Object.keys(o).some((k) => k !== 'rover' && k !== 'idioma')) return false
  if ((o.rover !== undefined && typeof o.rover !== 'string') || (o.idioma !== undefined && typeof o.idioma !== 'string')) return false
  return { rover: o.rover as string | undefined, idioma: o.idioma as string | undefined }
}

const str = (x: unknown): string | null => (typeof x === 'string' ? x : null)
/** What a published text answers (`sobre`) and where it shows on the site (`pagina`), by type. Only these four can ask @rover. */
const ASKING: Record<string, (c: Record<string, unknown>, id: string | null) => { sobre: string | null; pagina: string | null }> = {
  postagem: (_, id) => ({ sobre: null, pagina: id && `p/${id}` }),
  resposta: (c, id) => ({ sobre: str(c.alvo), pagina: id && `p/${id}` }),
  topico: (_, id) => ({ sobre: null, pagina: id && `t/${id}` }),
  'resposta-forum': (c) => ({ sobre: str(c.topico), pagina: str(c.topico) && `t/${c.topico}` }),
}

/**
 * The private side of an @rover mention, after the relay accepted the object: the request in her queue, or why not. null when the
 * object does not mark @rover. What comes back goes to her only, in this response.
 */
function roverRequestOf(person: string, object: Record<string, unknown>, relayAnswer: Record<string, unknown>, ask: { rover?: string; idioma?: string } | undefined) {
  const about = typeof object.tipo === 'string' ? ASKING[object.tipo] : undefined
  const corpo = (object.corpo ?? {}) as Record<string, unknown>
  const text = [typeof corpo.titulo === 'string' ? corpo.titulo : '', typeof corpo.texto === 'string' ? corpo.texto : ''].filter(Boolean).join('\n')
  if (!about || !mentionsRover(text)) return null
  const id = typeof relayAnswer.id === 'string' ? relayAnswer.id : typeof object.id === 'string' ? object.id : null
  const where = about(corpo, id)
  const r = enqueue(person, { rover: ask?.rover, origem: { tipo: 'mencao', objeto: id, sobre: where.sobre }, texto: text, idioma: ask?.idioma, pagina: where.pagina })
  if (r.ok) return { estado: 'na-fila', pedido: r.pedido.id, rover: r.pedido.rover }
  // no rover in the Hangar: @rover may invite her in the thread, in public, after this answer went out (own switch and limits)
  if (r.code === 'sem_rover' && id) later(() => inviteIfAllowed(person, { alvo: id, idioma: ask?.idioma ?? 'pt' }))
  return { estado: r.code === 'sem_rover' ? 'sem-rover' : 'recusado', codigo: r.code }
}
