// The person's own @rover requests: GET lists them (with the state and the rover's private answer), POST asks her rover privately
// about a post (nothing is published). Only her session reads or writes here; the rover reads through /api/rover/fila.
import type { NextRequest } from 'next/server'
import { NOT_READY, NO_CONSENT, SIGNED_OUT, answer, isFailure, jsonBody, refuse } from '@/lib/folgali/api'
import { issuersReady } from '@/lib/folgali/issuers'
import { consentOf } from '@/lib/folgali/vault'
import { enqueue, requestsOfPerson } from '@/lib/folgali/rover-queue'
import { refuseEnqueue } from '@/lib/folgali/rover-refusals'
import { accessFromRequest } from '@/lib/folgali/session'
import { findLeaks } from '@/lib/leak-detector'

export const dynamic = 'force-dynamic'

const FORM = { status: 400, code: 'corpo', message: 'O pedido não tem a forma esperada.' }

export async function GET(req: NextRequest) {
  if (!issuersReady()) return refuse(NOT_READY)
  const who = await accessFromRequest(req)
  if (!who) return refuse(SIGNED_OUT)
  return answer({ pedidos: requestsOfPerson(who.pessoa) })
}

export async function POST(req: NextRequest) {
  if (!issuersReady()) return refuse(NOT_READY)
  const body = await jsonBody(req, 8_192)
  if (isFailure(body)) return refuse(body)
  const who = await accessFromRequest(req)
  if (!who) return refuse(SIGNED_OUT)
  if (!consentOf(who.pessoa)) return refuse(NO_CONSENT)
  if (Object.keys(body).some((k) => !['texto', 'rover', 'sobre', 'onde', 'idioma'].includes(k)) || typeof body.texto !== 'string') return refuse(FORM)
  if (body.onde !== undefined && body.onde !== 'p' && body.onde !== 't') return refuse(FORM)
  if (body.sobre !== undefined && body.sobre !== null && typeof body.sobre !== 'string') return refuse(FORM)
  // the same leak check as what she publishes: a key or a password does not travel even to her own rover through folgali
  const leak = findLeaks(body.texto)[0]
  if (leak) return refuse({ status: 422, code: 'vazamento', message: 'O texto tem algo que parece dado sensível.', extra: { vazamento: leak.tipo } })
  const about = (body.sobre as string | null | undefined) ?? null
  const r = enqueue(who.pessoa, {
    rover: body.rover,
    origem: { tipo: 'pergunta', objeto: null, sobre: about },
    texto: body.texto,
    idioma: body.idioma,
    pagina: about ? `${body.onde === 't' ? 't' : 'p'}/${about}` : null,
  })
  if (!r.ok) return refuseEnqueue(r)
  const view = requestsOfPerson(who.pessoa).find((p) => p.id === r.pedido.id)
  return answer({ pedido: view }, 201)
}
